@claims @flow:policy-match
Feature: Policy match and coverage clauses

  Scenario: Advisor loads the demo packet and sees the matched policy with cited clauses
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I load the demo packet
    Then I land on a claim detail page
    And I eventually see the claim state "Documents pending"
    And I see "Atlântica Seguros"
    And I see "AP-2024-88421"
    And I see "Franquia"
    And I see "€300.00"
    And I see "Matched by"
    And I eventually see "Cláusula 4.2"
    And I see "A franquia de 300 EUR aplica-se a cada sinistro de colisão."
    When I open the policy clause citation for "4.2"
    Then I see "Page 1"
    And I see "Cláusula 4.2"
    When I go back to the claim
    And I reload the page
    Then I see "Cláusula 4.2"

  Scenario: Advisor uploads a packet with the wrong policy number
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I fill the claim email subject with "Apólice errada"
    And I attach the packet with the wrong policy number
    And I submit the claim packet
    Then I land on a claim detail page
    And I eventually see the claim state "Needs human review"
    And I eventually see "UNMATCHED_POLICY"
    And I see "No policy matched"
    And I see "AP-2024-99999"
